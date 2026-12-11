// Cloudflare Pages Function：意見回饋寫入
//
// 走 service_role 繞過 feedbacks 表的 RLS（不論 INSERT policy 是否存在都能寫）
// 含基本驗證 + IP rate limit（每 IP 每小時 5 次、每天 15 次）
// 2026-12 資安稽核 L2：只接受本站頁面發出的請求（header 可偽造，真正防線仍是 WAF／配額）；
// 沒有 RATE_LIMIT_KV 時回 503，不再默默放行（與 submit-guard 一致）。回饋表單沒有 Turnstile，所以不走 guardSubmission。

import { jsonResponse, handleOptions, isRequestFromAllowedSite } from '../../lib/cors.js';
import { getSignedInUserId } from '../../lib/auth-helper.js';
import { checkQuotas, getVisitorIp, ipKey, isIpBanned, quotaWindow } from '../../lib/rate-limit.js';
import { insert } from '../../lib/supabase-server.js';
import { logError } from '../../lib/logger.js';
import {
    FEEDBACK_TYPES, FEEDBACK_AREAS, FEEDBACK_FREQUENCIES, FEEDBACK_SOURCES,
    CONTENT_MAX_LEN, USE_CASE_MAX_LEN, PAGE_MAX_LEN, CANVAS_SUMMARY_MAX_LEN,
} from '../../lib/feedback-fields.js';

// 5000 個中文字約 15 KB，再加「什麼時候會用到」與其他欄位，16 KB 會誤擋
const MAX_BODY_BYTES = 32 * 1024;

const TYPES = new Set(FEEDBACK_TYPES);
const AREAS = new Set(FEEDBACK_AREAS);
const FREQUENCIES = new Set(FEEDBACK_FREQUENCIES);
const SOURCES = new Set(FEEDBACK_SOURCES);
// 目前頁面只收頁面種類（canvas、scheduleSubmit…），畫布內容只收「平台:路數」：兩者都帶不進頻道名稱或自由文字
const PAGE_RE = /^[a-z][A-Za-z0-9-]*$/;
const CANVAS_SUMMARY_RE = /^[a-z]{1,20}:\d{1,3}(,[a-z]{1,20}:\d{1,3}){0,5}$/;
/** migration 20261205194251 新增的欄位 */
const KIND_COLUMNS = ['area', 'frequency', 'use_case', 'liked_areas', 'stuck_areas', 'page', 'canvas_summary'];

function trimStr(s, max) {
    if (typeof s !== 'string') return '';
    return s.trim().slice(0, max);
}

const isRating = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= 5;

function validate(body) {
    if (!body || typeof body !== 'object') return '無效的請求資料';
    const { feedbackType, content } = body;
    if (!TYPES.has(feedbackType)) return 'feedbackType 必須為 bug / feature / experience / other';
    if (typeof content === 'string' && content.length > CONTENT_MAX_LEN) return `content 最多 ${CONTENT_MAX_LEN} 字`;
    // 使用體驗：一定要有分數，文字可不寫；其他類型一定要有文字
    if (feedbackType === 'experience') return isRating(body.rating) ? null : 'rating 必填';
    return trimStr(content, CONTENT_MAX_LEN) ? null : 'content 必填';
}

function pickAreas(value) {
    if (!Array.isArray(value)) return null;
    const list = [...new Set(value.filter((v) => AREAS.has(v)))];
    return list.length ? list : null;
}

const matching = (value, re, max) => (typeof value === 'string' && value.length <= max && re.test(value) ? value : null);

/** 依類型挑出新欄位，只回有值的：不認得的值直接丟掉，不讓整筆回饋失敗 */
function kindColumns(body) {
    const type = body.feedbackType;
    const columns = {
        area: type === 'bug' && AREAS.has(body.area) ? body.area : null,
        frequency: type === 'bug' && FREQUENCIES.has(body.frequency) ? body.frequency : null,
        // 以 code point 截，不把 emoji 切成半個
        use_case: type === 'feature' ? Array.from(trimStr(body.useCase, Infinity)).slice(0, USE_CASE_MAX_LEN).join('') || null : null,
        liked_areas: type === 'experience' ? pickAreas(body.likedAreas) : null,
        stuck_areas: type === 'experience' ? pickAreas(body.stuckAreas) : null,
        page: matching(body.page, PAGE_RE, PAGE_MAX_LEN),
        canvas_summary: matching(body.canvasSummary, CANVAS_SUMMARY_RE, CANVAS_SUMMARY_MAX_LEN),
    };
    return Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== null));
}

/** PostgREST 錯誤字串 → 物件；不是 JSON 回 null */
function parseDbError(errorText) {
    try {
        return JSON.parse(errorText || '') || null;
    } catch {
        return null;
    }
}

/** 舊的 feedback_type CHECK 還不認得 'experience'（migration 20261205194251 未套） */
function isOldTypeCheck(errorText) {
    const err = parseDbError(errorText);
    return err?.code === '23514' && typeof err.message === 'string' && err.message.includes('"feedbacks_feedback_type_check"');
}

/**
 * PostgREST 回「找不到某個欄位」（PGRST204）。只看錯誤物件的 code 與 message，
 * 不用整段字串比對：使用者內容剛好含欄位名稱時也不能誤觸重送。
 * @param {string|null} errorText
 * @param {string[]} columns
 */
function isMissingColumn(errorText, columns) {
    const err = parseDbError(errorText);
    return err?.code === 'PGRST204' && typeof err.message === 'string' && columns.some((c) => err.message.includes(`'${c}'`));
}

const without = (row, columns) => Object.fromEntries(Object.entries(row).filter(([k]) => !columns.includes(k)));

/** 個人配額：每小時 5 次、每天 15 次（沒有 IP 時不擋；KV 暫時讀寫失敗由 checkQuotas 放行） */
async function checkFeedbackRateLimit(kv, ip) {
    if (!ip) return true;
    const w = quotaWindow();
    const id = ipKey(ip);
    return (await checkQuotas(kv, [
        { key: `feedback:hour:${id}:${w.hour}`, limit: 5, ttl: 3700 },
        { key: `feedback:day:${id}:${w.day}`, limit: 15, ttl: 90000 },
    ])).ok;
}

export async function onRequestPost(context) {
    const { request, env } = context;

    if (!isRequestFromAllowedSite(request)) {
        return jsonResponse({ success: false, error: 'forbidden' }, 403, request);
    }
    if (!env.RATE_LIMIT_KV) {
        return jsonResponse({ success: false, error: 'not_configured' }, 503, request);
    }

    if (request.headers.get('Content-Type')?.includes('application/json') !== true) {
        return jsonResponse({ success: false, error: 'Invalid Content-Type' }, 400, request);
    }
    const contentLength = parseInt(request.headers.get('Content-Length') || '0', 10);
    if (contentLength > MAX_BODY_BYTES) {
        return jsonResponse({ success: false, error: 'Body too large' }, 413, request);
    }

    // Content-Length 可省略（chunked），實際大小要讀完再量一次
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
        return jsonResponse({ success: false, error: 'Body too large' }, 413, request);
    }
    let body;
    try {
        body = JSON.parse(text);
    } catch {
        return jsonResponse({ success: false, error: '無效的 JSON' }, 400, request);
    }

    const ip = getVisitorIp(request);
    if (isIpBanned(env, ip)) {
        return jsonResponse({ success: false, error: '已封鎖' }, 403, request);
    }

    // 先驗證再扣額度：被退回的請求不該用掉這小時的次數
    const validationError = validate(body);
    if (validationError) {
        return jsonResponse({ success: false, error: validationError }, 400, request);
    }

    if (!(await checkFeedbackRateLimit(env.RATE_LIMIT_KV, ip))) {
        return jsonResponse({ success: false, error: '提交次數已達上限，請稍後再試' }, 429, request);
    }

    // 取登入用戶 user_id（可選，匿名也允許）
    const userId = await getSignedInUserId(request, env);

    // 寫入
    const content = trimStr(body.content, CONTENT_MAX_LEN);
    let row = {
        feedback_type: body.feedbackType,
        content,
        source: SOURCES.has(body.source) ? body.source : null,
        // usage_time／usage_duration／nps_score 是舊表單的欄位：還開著舊版網頁的人照收
        usage_time: Array.isArray(body.usageTime) && body.usageTime.length
            ? body.usageTime.slice(0, 4).filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, 50))
            : null,
        usage_duration: trimStr(body.usageDuration, 50) || null,
        rating: typeof body.rating === 'number' ? Math.max(1, Math.min(5, Math.round(body.rating))) : null,
        nps_score: typeof body.npsScore === 'number' ? Math.max(0, Math.min(10, Math.round(body.npsScore))) : null,
        user_agent: trimStr(body.userAgent, 500) || null,
        screen_resolution: trimStr(body.screenResolution, 50) || null,
        window_size: trimStr(body.windowSize, 50) || null,
        theme: trimStr(body.theme, 20) || null,
        app_version: trimStr(body.version, 50) || null,
        // 表單已告知「內容會公開在 /status」且使用者開著開關才標 true；舊版或快取的頁面不會送這個欄位 → 永遠不公開。
        // 沒有文字（只給分數的使用體驗）沒有東西可公開
        public_notice: body.publicNotice === true && content !== '',
        ...kindColumns(body),
        // 欄位由 migration 20261128120000 新增；只有登入者才帶，migration 未套時匿名回饋不受影響
        ...(userId ? { user_id: userId } : {}),
    };

    let result = await insert(env, 'feedbacks', row);
    // 部署順序錯誤（網頁先上、migration 還沒套）時 PostgREST 回 PGRST204：去掉缺的欄位重送，回饋照樣送得出去。
    // 缺新欄位：分類資訊這筆不記；缺 public_notice：這筆不公開
    for (const columns of [KIND_COLUMNS, ['public_notice']]) {
        if (result.ok || !isMissingColumn(result.error, columns)) continue;
        row = without(row, columns);
        result = await insert(env, 'feedbacks', row);
    }
    // 同樣是 migration 未套：舊 CHECK 不收使用體驗，改記成「其他」，分數與文字照樣留下
    if (!result.ok && row.feedback_type === 'experience' && isOldTypeCheck(result.error)) {
        row = { ...row, feedback_type: 'other' };
        result = await insert(env, 'feedbacks', row);
    }
    if (!result.ok) {
        // 只記錯誤代碼與訊息：details 會帶整列資料（使用者寫的內容）
        const dbError = parseDbError(result.error);
        await logError(env, 'feedback-submit', 'insert feedbacks failed', {
            metadata: { status: result.status, code: dbError?.code, error: String(dbError?.message ?? '').slice(0, 300) },
            requestIp: ip,
            userId: userId || undefined,
        });
        return jsonResponse({ success: false, error: '寫入失敗，請稍後再試' }, 500, request);
    }

    return jsonResponse({ success: true }, 200, request);
}

export async function onRequestOptions(context) {
    return handleOptions(context.request);
}
